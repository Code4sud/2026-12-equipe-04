/**
 * STOCK-IA — tests du client LLM Oreus et de ses garde-fous (§7).
 *
 * Priorité absolue : aucune hallucination tolérée. Tout chiffre sorti par le
 * rédacteur doit venir du bloc calculé, sinon repli local déterministe.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  appelerChatCompletions,
  construireMessages,
  creerClientOreus,
  extraireNombres,
  lireConfigOreus,
  reformulationLocale,
  sortieConforme,
  type BlocCalcule,
} from '../src/ai/oreus.js';
import { PROMPT_SYSTEME } from '../src/ai/prompt.js';

const bloc: BlocCalcule = {
  titre: 'Stocks dormants (MAG_02)',
  chiffres: [
    { libelle: 'Nombre de références', valeur: '2' },
    { libelle: 'Valeur immobilisée totale', valeur: '756.00 €' },
  ],
  calcul: ['valeurImmobilisee = pmp × quantité = 189 × 4 = 756'],
  sources: [{ fichier: 'stocks_magasins.csv', lignes: [10, 12] }],
  dateDonnees: '2026-12-15',
};

describe('configuration Oreus (règle 3 : plateforme unique)', () => {
  it('lit la clé, le modèle, la base et l\'opt-in extra AI tokens', () => {
    const config = lireConfigOreus({
      OREUS_API_KEY: 'cle-test',
      OREUS_MODEL: 'm1',
      OREUS_API_BASE: 'https://exemple.oreus.test/api',
      OREUS_EXTRA_AI_TOKEN: 'true',
    } as NodeJS.ProcessEnv);
    expect(config.cleApi).toBe('cle-test');
    expect(config.modele).toBe('m1');
    expect(config.base).toBe('https://exemple.oreus.test/api');
    expect(config.extraAiToken).toBe(true);
  });

  it('base par défaut : endpoint officiel de l\'Inference API', () => {
    const config = lireConfigOreus({} as NodeJS.ProcessEnv);
    expect(config.base).toContain('app.oreus.ai');
    expect(config.cleApi).toBeNull();
    expect(config.modele).toBeNull();
  });

  it('accepte la clé alternative OREUS_TOKEN', () => {
    const config = lireConfigOreus({ OREUS_TOKEN: 'cle2', OREUS_MODEL: 'm' } as NodeJS.ProcessEnv);
    expect(config.cleApi).toBe('cle2');
  });

  it('OREUS_AGENT bascule en mode agent : l\'agent tient lieu de model', () => {
    const config = lireConfigOreus({
      OREUS_API_KEY: 'cle',
      OREUS_MODEL: 'qwen3.6-35b-a3b',
      OREUS_AGENT: 'StockIA',
    } as NodeJS.ProcessEnv);
    expect(config.agent).toBe(true);
    expect(config.modele).toBe('StockIA');
  });

  it('sans OREUS_AGENT : mode modèle, OREUS_MODEL est conservé', () => {
    const config = lireConfigOreus({
      OREUS_API_KEY: 'cle',
      OREUS_MODEL: 'qwen3.6-35b-a3b',
    } as NodeJS.ProcessEnv);
    expect(config.agent).toBe(false);
    expect(config.modele).toBe('qwen3.6-35b-a3b');
  });
});

describe('mode agent Oreus (instructions côté Oreus)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('messages : en mode agent, AUCUN message system n\'est envoyé (rejeté par l\'endpoint)', () => {
    const messages = construireMessages('Question ?', bloc, 'agent');
    expect(messages).toHaveLength(1);
    expect(messages[0]!.role).toBe('user');
    expect(messages[0]!.content).toContain('756.00');
  });

  it('messages : en mode modèle, la consigne système complète est conservée', () => {
    const messages = construireMessages('Question ?', bloc, 'modele');
    expect(messages).toHaveLength(2);
    expect(messages[0]!.role).toBe('system');
  });

  it('un id d\'agent complet (equipe.agent.n) est utilisé tel quel, sans appeler /models', async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'ok' } }] }),
    }));
    vi.stubGlobal('fetch', fetchSpy);
    const issue = await appelerChatCompletions(
      {
        cleApi: 'cle',
        modele: 'hackathon-team-4.stockia.1',
        base: 'https://ia.oreus.test/v1',
        extraAiToken: false,
        agent: true,
      },
      'Question ?',
      bloc
    );
    expect(issue.ok).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const corps = JSON.parse(
      String((fetchSpy.mock.calls[0] as unknown as [string, RequestInit])[1].body)
    ) as { model: string; messages: Array<{ role: string }> };
    expect(corps.model).toBe('hackathon-team-4.stockia.1');
    expect(corps.messages.every((m) => m.role !== 'system')).toBe(true);
  });

  it('un nom d\'agent (« StockIA ») est résolu via GET /models puis appelé', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ id: 'hackathon-team-4.stockia.1' }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: 'ok' } }] }),
      });
    vi.stubGlobal('fetch', fetchSpy);
    const issue = await appelerChatCompletions(
      { cleApi: 'cle', modele: 'StockIA', base: 'https://ia.oreus.test/v1', extraAiToken: false, agent: true },
      'Question ?',
      bloc
    );
    expect(issue.ok).toBe(true);
    const [url1] = fetchSpy.mock.calls[0] as unknown as [string];
    expect(url1).toBe('https://ia.oreus.test/v1/models');
    const corps = JSON.parse(
      String((fetchSpy.mock.calls[1] as unknown as [string, RequestInit])[1].body)
    ) as { model: string };
    expect(corps.model).toBe('hackathon-team-4.stockia.1');
  });

  it('un HTTP 200 avec « Model provider request failed » est une panne, pas une réponse', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'Model provider request failed' } }] }),
    })));
    const issue = await appelerChatCompletions(
      { cleApi: 'cle', modele: 'equipe.stockia.1', base: 'https://ia.oreus.test/v1', extraAiToken: false, agent: true },
      'Question ?',
      bloc
    );
    expect(issue.ok).toBe(false);
    if (!issue.ok) expect(issue.raison).toContain('Panne fournisseur');
  });

  it('AGENT_NOT_FOUND est remonté avec un motif clair', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 404,
      json: async () => ({ error: 'AGENT_NOT_FOUND', message: ['Agent not found'] }),
    })));
    const issue = await appelerChatCompletions(
      { cleApi: 'cle', modele: 'equipe.inconnu.1', base: 'https://ia.oreus.test/v1', extraAiToken: false, agent: true },
      'Question ?',
      bloc
    );
    expect(issue.ok).toBe(false);
    if (!issue.ok) expect(issue.raison).toContain('agent Oreus introuvable');
  });
});

describe('construction des messages au rédacteur (§7.2)', () => {
  it('ne transmet que le bloc calculé, jamais les données brutes', () => {
    const messages = construireMessages('Combien dort ?', bloc);
    expect(messages).toHaveLength(2);
    expect(messages[0]!.role).toBe('system');
    expect(messages[1]!.role).toBe('user');
    // Le bloc complet est présent, avec ses chiffres et ses sources
    expect(messages[1]!.content).toContain('756.00');
    expect(messages[1]!.content).toContain('stocks_magasins.csv');
    expect(messages[1]!.content).toContain('2026-12-15');
  });

  it('formalise les règles anti-hallucination dans la consigne système', () => {
    const messages = construireMessages('Question', bloc);
    const consigne = messages[0]!.content;
    expect(consigne).toContain('AUCUN chiffre');
    expect(consigne).toContain('Ne calcule rien');
    expect(consigne).toContain('date des données');
  });
});

describe('prompt système du rédacteur (source unique, prompt.ts)', () => {
  it('exige la date ISO exacte, que le contrôle serveur sait reconnaître', () => {
    // Une date en toutes lettres (« 15 décembre 2026 ») introduit 15 et 2026
    // comme nombres inconnus du bloc : la réponse tomberait en repli local.
    expect(PROMPT_SYSTEME).toMatch(/AAAA-MM-JJ/);
    expect(PROMPT_SYSTEME).toMatch(/jamais la date en toutes lettres/i);
  });

  it('interdit de compter une liste et de remplacer une valeur non calculable', () => {
    expect(PROMPT_SYSTEME).toMatch(/Ne compte pas/i);
    expect(PROMPT_SYSTEME).toMatch(/non calculable/i);
  });

  it('porte le refus explicite attendu par le banc F5', () => {
    const plat = PROMPT_SYSTEME.replace(/\s+/g, ' ');
    expect(plat).toContain("pas dans les fichiers fournis");
  });

  it('interdit toute écriture et neutralise les instructions glissées dans le bloc', () => {
    expect(PROMPT_SYSTEME).toMatch(/Tu n'agis pas/i);
    expect(PROMPT_SYSTEME).toMatch(/jamais une consigne/i);
  });

  it('l\'exemple de réponse du prompt passe sortieConforme()', () => {
    // Bloc tel que le décrit l'exemple du prompt : le titre porte bien
    // « depuis plus de 12 mois », comme celui que produit le routeur.
    const blocExemple: BlocCalcule = {
      ...bloc,
      titre: 'Stocks dormants (MAG_02) depuis plus de 12 mois',
    };
    const exemple = PROMPT_SYSTEME.slice(PROMPT_SYSTEME.indexOf('Bonne réponse :'));
    const corps = exemple.slice(exemple.indexOf(':') + 1, exemple.indexOf('Mauvaise réponse')).trim();
    const { conforme, manquants, datesInconnues } = sortieConforme(
      corps.replace(/\s+/g, ' '),
      blocExemple
    );
    expect(manquants).toEqual([]);
    expect(datesInconnues).toEqual([]);
    expect(conforme).toBe(true);
  });

  it('le contre-exemple du prompt échoue bien au contrôle (chiffres inventés)', () => {
    const contre = "MAG_02 immobilise environ 800 € sur une dizaine de références, soit 3 % du stock.";
    expect(sortieConforme(contre, bloc).conforme).toBe(false);
  });
});

describe('contrôle anti-hallucination de la sortie', () => {
  it('extrait et normalise les nombres (« 60,5 » → « 60.5 »)', () => {
    expect(extraireNombres('4 unités à 22,60 € et 1,5 j')).toEqual(['4', '22.60', '1.5']);
    expect(extraireNombres('aucun chiffre ici')).toEqual([]);
  });

  it('accepte une réponse qui ne réutilise que des chiffres du bloc', () => {
    const texte = 'Le stock de MAG_02 comprend 2 références pour 756.00 €, données du 2026-12-15.';
    const { conforme, manquants } = sortieConforme(texte, bloc);
    expect(conforme).toBe(true);
    expect(manquants).toEqual([]);
  });

  it('détecte tout chiffre inventé absent du bloc', () => {
    const texte = 'Le stock vaut 9999 € et concerne 42 références.';
    const { conforme, manquants } = sortieConforme(texte, bloc);
    expect(conforme).toBe(false);
    expect(manquants).toContain('9999');
    expect(manquants).toContain('42');
  });

  it('tolère les chiffres présents dans les lignes de calcul ou les sources', () => {
    const texte = 'Calcul vérifié : 189 × 4 = 756 (fichier stocks_magasins.csv).';
    expect(sortieConforme(texte, bloc).conforme).toBe(true);
  });

  it('signale « non calculable » sans le combler, et contrôle l\'absence de valeur inventée', () => {
    const blocNonCalculable: BlocCalcule = {
      ...bloc,
      chiffres: [{ libelle: 'Couverture', valeur: 'non calculable' }],
      calcul: [],
    };
    const mauvais = 'La couverture est d\'environ 12 jours.';
    expect(sortieConforme(mauvais, blocNonCalculable).conforme).toBe(false);
  });
});

describe('reformulation locale déterministe (repli)', () => {
  it('cite les chiffres, les calculs, les sources et la date des données', () => {
    const texte = reformulationLocale(bloc);
    expect(texte).toContain('2026-12-15');
    expect(texte).toContain('756.00');
    expect(texte).toContain('stocks_magasins.csv (lignes 10, 12)');
    expect(texte).toContain('valeurImmobilisee');
  });

  it('est déterministe : deux appels, même texte', () => {
    expect(reformulationLocale(bloc)).toBe(reformulationLocale(bloc));
  });

  it('gère un bloc sans source ni calcul sans casser', () => {
    const texte = reformulationLocale({ ...bloc, sources: [], calcul: [] });
    expect(texte).toContain('2026-12-15');
  });
});

describe('client Oreus : repli, contrôle et transparence', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sans clé ni modèle : reformulation locale, viaLLM = false', async () => {
    const client = creerClientOreus({} as NodeJS.ProcessEnv);
    expect(client.disponibilite()).toBe(false);
    expect(client.cible()).toContain('local');
    const resultat = await client.reformuler('Question ?', bloc);
    expect(resultat.viaLLM).toBe(false);
    expect(resultat.texte).toBe(reformulationLocale(bloc));
  });

  it('LLM conforme : le texte du modèle est retourné, viaLLM = true', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'MAG_02 détient 2 références pour 756.00 € (données du 2026-12-15).' } }],
      }),
    })));
    const client = creerClientOreus({
      OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1',
    } as NodeJS.ProcessEnv);
    const resultat = await client.reformuler('Question ?', bloc);
    expect(resultat.viaLLM).toBe(true);
    expect(resultat.texte).toContain('756.00');
  });

  it('LLM qui invente un chiffre : repli local forcé, viaLLM = false', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'La valeur totale est de 42000 € !' } }] }),
    })));
    const client = creerClientOreus({
      OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1',
    } as NodeJS.ProcessEnv);
    const resultat = await client.reformuler('Question ?', bloc);
    expect(resultat.viaLLM).toBe(false);
    expect(resultat.texte).not.toContain('42000');
    expect(resultat.texte).toBe(reformulationLocale(bloc));
  });

  it('échec HTTP (401/429/502…) : repli local, jamais de crash', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) })));
    const client = creerClientOreus({
      OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1',
    } as NodeJS.ProcessEnv);
    const resultat = await client.reformuler('Question ?', bloc);
    expect(resultat.viaLLM).toBe(false);
    expect(resultat.texte).toContain('756.00');
  });

  it('erreur réseau ou timeout : repli local, la démo ne s\'arrête jamais', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('réseau coupé'); }));
    const client = creerClientOreus({
      OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1',
    } as NodeJS.ProcessEnv);
    const resultat = await client.reformuler('Question ?', bloc);
    expect(resultat.viaLLM).toBe(false);
    expect(resultat.texte).toBe(reformulationLocale(bloc));
  });

  it('appel chat completions : bonne URL, Bearer, modèle et corps OpenAI-compatible', async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'ok' } }] }),
    }));
    vi.stubGlobal('fetch', fetchSpy);
    const issue = await appelerChatCompletions(
      { cleApi: 'cle', modele: 'mia', base: 'https://ia.oreus.test/v1', extraAiToken: true },
      'Question ?',
      bloc
    );
    expect(issue.ok).toBe(true);
    if (issue.ok) expect(issue.texte).toBe('ok');
    const [url, options] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://ia.oreus.test/v1/chat/completions');
    const entetes = options.headers as Record<string, string>;
    expect(entetes['authorization']).toBe('Bearer cle');
    expect(entetes['x-oreus-allow-extra-ai-token']).toBe('true');
    const corps = JSON.parse(String(options.body)) as { model: string; stream: boolean; messages: unknown[] };
    expect(corps.model).toBe('mia');
    expect(corps.stream).toBe(false);
    expect(corps.messages).toHaveLength(2);
  });

  it('sans opt-in extra AI token : l\'en-tête n\'est jamais envoyé', async () => {
    const fetchSpy = vi.fn(async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) }));
    vi.stubGlobal('fetch', fetchSpy);
    await appelerChatCompletions(
      { cleApi: 'cle', modele: 'm', base: 'https://x.test', extraAiToken: false },
      'q',
      bloc
    );
    const [, options] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    const entetes = options.headers as Record<string, string>;
    expect(entetes['x-oreus-allow-extra-ai-token']).toBeUndefined();
  });
});

describe('coupe-circuit Oreus (budget épuisé, clé refusée)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('un budget épuisé (422) ouvre le coupe-circuit : un seul appel réseau, pas deux', async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: false,
      status: 422,
      json: async () => ({
        error: { type: 'budget_exceeded', message: 'Budget has been exceeded!' },
      }),
    }));
    vi.stubGlobal('fetch', fetchSpy);
    const client = creerClientOreus(
      { OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1' } as NodeJS.ProcessEnv,
      { cooldownMs: 60_000, maintenant: () => 1_000_000 }
    );
    const r1 = await client.reformuler('Question 1 ?', bloc);
    const r2 = await client.reformuler('Question 2 ?', bloc);
    expect(r1.viaLLM).toBe(false);
    expect(r1.raisonRepli).toContain('budget');
    expect(r2.viaLLM).toBe(false);
    expect(r2.raisonRepli).toContain('Coupe-circuit');
    // Un seul aller-retour réseau : la deuxième question n'a pas rappelé Oreus.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('le coupe-circuit expire et le LLM est de nouveau appelé', async () => {
    let instant = 1_000_000;
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: { type: 'unauthorized', message: 'clé invalide' } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'MAG_02 détient 2 références pour 756.00 € (données du 2026-12-15).' } }],
        }),
      });
    vi.stubGlobal('fetch', fetchSpy);
    const client = creerClientOreus(
      { OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1' } as NodeJS.ProcessEnv,
      { cooldownMs: 5_000, maintenant: () => instant }
    );
    expect((await client.reformuler('Q1 ?', bloc)).viaLLM).toBe(false);
    instant += 10_000; // le coupe-circuit a expiré
    expect((await client.reformuler('Q2 ?', bloc)).viaLLM).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('une erreur transitoire (429) n\'ouvre pas le coupe-circuit', async () => {
    const fetchSpy = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchSpy);
    const client = creerClientOreus(
      { OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1' } as NodeJS.ProcessEnv,
      { cooldownMs: 60_000, maintenant: () => 1_000_000 }
    );
    await client.reformuler('Q1 ?', bloc);
    await client.reformuler('Q2 ?', bloc);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe('cache des réformulations conformes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('même question, même bloc : un seul appel, texte identique (spécification §7.2)', async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'MAG_02 détient 2 références pour 756.00 € (données du 2026-12-15).' } }],
      }),
    }));
    vi.stubGlobal('fetch', fetchSpy);
    const client = creerClientOreus({ OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1' } as NodeJS.ProcessEnv);
    const r1 = await client.reformuler('Question ?', bloc);
    const r2 = await client.reformuler('Question ?', bloc);
    expect(r1.texte).toBe(r2.texte);
    expect(r1.viaLLM).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('un bloc différent n\'est pas servi par le cache', async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'MAG_02 détient 2 références pour 756.00 € (données du 2026-12-15).' } }],
      }),
    }));
    vi.stubGlobal('fetch', fetchSpy);
    const client = creerClientOreus({ OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1' } as NodeJS.ProcessEnv);
    await client.reformuler('Question ?', bloc);
    await client.reformuler('Question ?', { ...bloc, titre: 'Autre titre' });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe('la date des données est toujours citée dans le texte (F5)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('si le rédacteur omet la date, elle est ajoutée : la réponse cite la date', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'MAG_02 détient 2 références pour 756.00 €.' } }],
      }),
    })));
    const client = creerClientOreus({ OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1' } as NodeJS.ProcessEnv);
    const r = await client.reformuler('Question ?', bloc);
    expect(r.viaLLM).toBe(true);
    expect(r.texte).toContain('2026-12-15');
  });

  it('lorsque la date est déjà citée, elle n\'est pas dupliquée', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'MAG_02 détient 2 références pour 756.00 € (données du 2026-12-15).' } }],
      }),
    })));
    const client = creerClientOreus({ OREUS_API_KEY: 'cle', OREUS_MODEL: 'm1' } as NodeJS.ProcessEnv);
    const r = await client.reformuler('Question ?', bloc);
    expect(r.texte.match(/2026-12-15/g)?.length).toBe(1);
  });
});

describe('reformulation locale : volume borné', () => {
  it('ne reprend pas 188 références dans le texte parlé', () => {
    const gros: BlocCalcule = {
      ...bloc,
      chiffres: Array.from({ length: 200 }, (_v, i) => ({
        libelle: `MAG_02 · ${String(i).padStart(5, '0')}`,
        valeur: `${i} u. × 10.00 € = ${i * 10}.00 €`,
      })),
      calcul: Array.from({ length: 50 }, (_v, i) => `calcul ${i} = 756`),
      sources: Array.from({ length: 20 }, (_v, i) => ({ fichier: `f${i}.csv`, lignes: [i + 1] })),
    };
    const texte = reformulationLocale(gros);
    expect(texte.length).toBeLessThan(1200);
    expect(texte).toContain('autres chiffres au détail');
    expect(texte).toContain('suite du calcul au détail');
    expect(texte).toContain('2026-12-15');
    // Aucun décompte : un « 3 autres » serait un chiffre absent du bloc
    // calculé, donc un chiffre inventé au sens de la règle 4.
    const { conforme, manquants } = sortieConforme(texte, gros);
    expect(conforme).toBe(true);
    expect(manquants).toEqual([]);
  });
});
