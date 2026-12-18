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
