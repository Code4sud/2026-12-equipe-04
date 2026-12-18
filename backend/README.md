# STOCK-IA — backend (API REST et moteur décisionnel)

Moteur d'approvisionnement mutualisé des garages du ministère de l'Intérieur :
cascade d'approvisionnement en 3 niveaux, alertes de rupture, stocks dormants,
prévisions, assistant sourcé et workflow de validation humaine. **TypeScript
strict + Express + PostgreSQL**, repli CSV garanti pour la démonstration.

> Ce backend porte TOUTE la logique métier (§9.2 de la spécification). Le front
> n'affiche que ce que l'API renvoie : avec la date des données, les sources et
> le calcul.

## Démarrage complet

### 1. Avec Docker (recommandé, tout-en-un)

**Setup minimal, sans clé et sans `.env`** : c'est le parcours par défaut pour
les développeurs, il ne demande que Docker.

```bash
# À la racine du dépôt : PostgreSQL + API + front + ingress nginx
docker compose up -d --build    # ou : make up
```

Rien d'autre à faire. Sans `OREUS_API_KEY`, l'assistant répond en rédaction
locale déterministe (aucune perte de fonctionnalité, cf. section IA). Sans les
CSV du sujet, l'API charge le **jeu de démonstration fictif** généré à la volée.

Points d'entrée (une seule porte, l'ingress nginx sur le port 8080) :

| URL | Contenu |
| --- | --- |
| <http://localhost:8080/api/health> | État de l'API, source des données, volumes, état de l'IA |
| <http://localhost:8080/healthz> | Santé de l'ingress lui-même |
| <http://localhost:8080/> | Front (placeholder en attendant le build React + Vite) |

Pour brancher les **vrais CSV du sujet** (le zip est à la racine du dépôt) :

```bash
unzip -o STOCK-IA_Dataset_Hackathon_3_Magasins.zip -d backend/data/
docker compose exec api node dist/scripts/import-csv.js
docker compose restart api
```

Pour **activer le rédacteur LLM Oreus** : renseigner `OREUS_API_KEY` et
`OREUS_MODEL` dans un `.env` à la racine (voir `backend/.env.example`), puis
`docker compose up -d api`.

À savoir : le démarrage (`migrate` + `import`) est **non destructif et
idempotent**. Reconstruire les images ou relancer `docker compose up` ne perd
ni les CSV importés ni les validations. Pour repartir de zéro :
`make clean` (`docker compose down -v`).

### 2. En local (développement)

```bash
cd backend
npm install

# Optionnel : base PostgreSQL (sinon repli CSV / jeu de démo automatique)
export DATABASE_URL=postgres://stockia:stockia@localhost:5432/stockia
npm run db:migrate           # applique db/schema.sql
npm run db:samples           # génère le jeu de démo FICTIF (§6.2) → data/
npm run db:import            # charge les CSV de data/ dans PostgreSQL

npm run dev                  # API sur http://localhost:3000
```

Aucun `.env` n'est obligatoire : toutes les variables ont une valeur par défaut
utilisable en développement (`CSV_DIR=./data`, repli automatique sur le jeu de
démonstration, IA en rédaction locale).

### 3. Jeu de données

L'API cherche ses données dans l'ordre suivant :

1. **PostgreSQL** (si `DATABASE_URL` est joignable) ;
2. **les 5 CSV du sujet** dans `CSV_DIR` (défaut `./data`, ignoré par git) ;
3. **le jeu de démonstration fictif** (§6.2), généré à la volée, identifié
   comme tel (jamais présenté comme donnée du sujet).

Les CSV réels (`stocks_magasins.csv`, `mouvements_stocks.csv`,
`referentiel_equivalences.csv`, `catalogue_fournisseurs.csv`,
`referentiel_magasins.csv`) sont UTF-8, séparateur `;` (§6.1). Ils ne sont
**jamais commités** : `backend/.gitignore` exclut tout `data/*` sauf son
`README.md`.

`npm run db:import` échoue avec un message clair (exit 1) s'il ne trouve aucun
CSV dans le dossier, plutôt que d'écrire un rapport qualité vide. Le dossier
`db/seed.sql` reste disponible pour un jeu de test SQL manuel.

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Serveur Express en rechargement à chaud |
| `npm run typecheck` | Vérification TypeScript stricte |
| `npm test` | Tests vitest (formules, cascade, alertes, dormants, validations) |
| `npm run db:migrate` | Applique `db/schema.sql` |
| `npm run db:import` | Importe les 5 CSV + rapport qualité dans PostgreSQL |
| `npm run db:samples` | Génère le jeu de démonstration fictif |

## API REST (§9.5)

| Méthode et route | Rôle |
| --- | --- |
| `GET /api/health` | État du service, date des données, volumes |
| `POST /api/cascade` | Corps `{ magasin, reference \| vehicule, quantite }` : les 3 niveaux, recommandation, sources, calculs |
| `GET /api/alertes?magasin=` | Alertes de rupture classées par criticité |
| `GET /api/dormants?seuilMois=12&magasin=` | Stock dormants, valeur totale, redistribution |
| `GET /api/previsions?magasin=` | Prévisions 1, 3 et 6 mois + indice de fiabilité |
| `GET /api/referentiel` | Magasins, fournisseurs, pièces, équivalences |
| `GET /api/recherche?q=` | Recherche de pièces (libellé, véhicule, équivalences) |
| `GET /api/qualite` | Rapport de qualité des données (F1) |
| `POST /api/validations` | Crée une proposition (statut `proposee`, F7) |
| `POST /api/validations/decision` | Acte humain : `{ id, statut: validee\|refusee, utilisateur }` |
| `GET /api/validations?statut=` | Journal des propositions et validations |
| `POST /api/assistant` | Question en français, réponse structurée et sourcée (F5) |

Chaque réponse de calcul porte `dateDonnees`, `sources` et `calcul` (règle 4).
**Aucune commande ni aucun transfert n'est émis sans une ligne `validee`** : le
bouton de validation est l'unique déclencheur (F7).

## IA branchée sur Oreus (F5 / §7)

L'assistant conversationnel est un **routeur et rédacteur branché sur l'Oreus
Inference API** (règle 3 : plateforme et SDK Oreus uniquement, aucune autre IA).

- **Le LLM ne calcule jamais** : le routeur (`src/ai/router.ts`) traduit la
  question en appel d'une fonction de calcul déterministe (`src/domain/`), puis
  n'envoie au modèle que le **bloc de résultats déjà calculés**
  (`chiffres`, `calcul`, `sources`, `dateDonnees`) pour rédaction.
- **Contrôle anti-hallucination** : toute sortie du modèle est vérifiée contre
  le bloc ; un nombre absent fait retomber la réponse sur la reformulation
  locale déterministe. Aucune estimation, aucun chiffre invérifiable.
- **Refus explicite** hors périmètre : jamais d'estimation, réponse 100 %
  déterministe sans envoi au modèle.
- **Deux modes** (même endpoint `chat/completions`) :
  - *agent* (`OREUS_AGENT` renseigné, ex. `StockIA`) : l'agent Oreus porte la
    consigne système (côté Oreus) ; le nom est résolu en id d'agent
    (`<equipe>.<agent>.<n>`) par `GET /models` avec la clé agent, puis passé dans
    `model`. Le message `system` est **omis** (l'endpoint agent le rejette :
    « Model provider request failed ») ;
  - *modèle* (`OREUS_MODEL` seul) : la consigne système de `src/ai/prompt.ts`
    est envoyée en message `system`, comme avant.
  Le mode agent est sélectionné automatiquement dès que `OREUS_AGENT` est non
  vide ; sans lui, `OREUS_MODEL` sert de modèle brut.
- **Réversibilité** : tout l'appel Oreus est isolé dans `src/ai/oreus.ts`
  (endpoint unique `chat/completions`). Sans clé configurée, la chaîne passe en
  reformulation locale, sans perte de fonctionnalité.
- **Transparence** : `iaUtilisee` (le texte vient-il réellement du LLM),
  `iaCible` et `iaRaisonRepli` figurent dans la réponse, avec la date des
  données, les sources et le calcul.
- **Date citée obligatoirement (F5)** : si le rédacteur omet la date des
  données dans son texte, elle est ajoutée (`… (données du AAAA-MM-JJ)`).
- **Coupe-circuit** : une panne définitive côté Oreus (budget épuisé HTTP 422
  `budget_exceeded`, clé refusée 401/403) suspend les appels pendant 5 minutes
  au lieu de payer un aller-retour voué à l'échec à chaque question. Les pannes
  transitoires (429, 502, réseau) ne déclenchent pas le coupe-circuit.
- **Cache des réformulations** : une même question sur un même bloc calculé
  rend exactement le même texte (spécification §7.2) sans second appel ;
  un bloc différent n'est jamais servi par le cache.
- **Réponses lisibles** : les listes du texte parlé sont bornées (4 chiffres,
  3 calculs, 3 sources) **sans décompte** (« 3 autres » serait un nombre
  absent du bloc, donc un chiffre inventé). Le détail complet reste dans les
  champs structurés `chiffres`, `calcul` et `sources` de la réponse.
- **Référence introuvable** : en cascade, une pièce non reconnue produit un
  refus explicite (`titre: « Référence introuvable »`, `refus`) au lieu de
  lancer le calcul sur une pièce arbitraire du référentiel.
- **Performance** : `calculerAlertes`, `calculerDormants` et
  `calculerPrevisions` sont mémoïsés par jeu de données (WeakMap, clé
  `(seuil, magasin)` pour les dormants et le magasin pour les prévisions).
  Sur les CSV réels, `calculerPrevisions` coûtait ~1,4 s à chaque appel ; il
  n'est plus rejoué par le tableau de bord, le pilotage et l'assistant.

### Configuration (dans `.env`, jamais commité)

| Variable | Rôle |
| --- | --- |
| `OREUS_API_KEY` | Clé API Bearer (organisation, modèle ou agent) |
| `OREUS_MODEL` | `externalModelId` du modèle, ou id d'agent |
| `OREUS_API_BASE` | Base de l'Inference API (défaut : endpoint officiel) |
| `OREUS_EXTRA_AI_TOKEN` | `true` pour opter explicitement pour les extra AI tokens |

Étapes : créer une clé sur la console Oreus (API keys de l'organisation),
choisir un modèle via `GET /api/v1/external/inference/models`, renseigner les
deux variables, redémarrer l'API. Vérification : `GET /api/health` affiche
`ia.llmConfigure: true`, et `POST /api/assistant` renvoie `iaUtilisee: true`.

### Exemple de cascade

```bash
curl -X POST http://localhost:3000/api/cascade \
  -H 'Content-Type: application/json' \
  -d '{"magasin":"MAG_01","reference":"BATT-MOTO-12","quantite":4}'
```

Renvoie les 3 niveaux (`local` → `transfert interne` → `fournisseurs`) avec la
meilleure recommandation, ses sources, ses calculs et son statut `proposee`.

## Architecture

```
backend/
  db/            schema.sql, seed.sql, README.md (PostgreSQL)
  scripts/       migrate.ts, import-csv.ts, generate-samples.ts
  src/
    config.ts    PORT, DATABASE_URL, CSV_DIR, CORS_ORIGIN
    index.ts     démarrage : PostgreSQL si dispo, repli CSV, secours démo
    app.ts       routes API, validation zod, erreurs centralisées
    data/        csv.ts (lecture), qualidade.ts (contrôle qualité F1),
                 generateur.ts (jeu de démo §6.2), jeu.ts (chargement)
    db/          pool.ts, jeuPostgres.ts (lecture des tables → JeuDonnees)
    domain/      types.ts, rules.ts (formules §5, fonctions pures testées),
                 refs.ts (normalisation libellés, graphe d'équivalences),
                 moteurs.ts (cascade, alertes, dormants, prévisions, validations)
    ai/          router.ts (question → intention → appel domain/), oreus.ts
                 (client SDK Oreus ISOLÉ, réversibilité PSSI)
  test/          rules.test.ts, moteurs.test.ts
```

- **Les formules (§5) ne vivent QUE dans `domain/rules.ts`** : fonctions pures,
  testées (`test/rules.test.ts`), utilisées partout. Aucune adaptation locale.
- **Multisite natif** : aucun code ni constante lié à trois magasins. Un
  nouveau site = ses lignes dans les référentiels, zéro changement de code.
- **L'assistant n'est jamais un calculateur** : le routeur (`ai/router.ts`)
  choisit une fonction déterministe, le rédacteur (SDK Oreus, isolé dans
  `ai/oreus.ts`) reformule. Toute question hors périmètre → refus explicite,
  jamais d'estimation.

## Conteneurisation (§9.8)

```
docker-compose.yml   db PostgreSQL 16 + api + front + ingress nginx
infra/nginx/         ingress.conf (reverse proxy : /api/ → Express, / → front)
Makefile             make up / down / logs / test / typecheck / dev
```

- **Ingress nginx** : porte d'entrée unique HTTP sur le port 8080, routage
  `/api/` vers le backend et `/` vers le front, en-têtes de sécurité minimaux.
- Le service `front` est un **placeholder** : l'équipe frontend remplace ce
  service par le build React + Vite réel, sans toucher au backend.
- Repli CSV documenté : si PostgreSQL est indisponible, l'API lit directement
  les CSV dans `CSV_DIR`, la démonstration ne dépend jamais d'un souci
  d'infrastructure.

## Qualité des données (F1 / §6.3)

Le rapport de qualité est un **livrable affiché dans l'outil**
(`GET /api/qualite`) : aucun nettoyage silencieux. Chaque anomalie est
détectée → documentée → traitée → mesurée.

| Famille d'anomalie | Contrôle | Traitement retenu |
| --- | --- | --- |
| Format | UTF-8, séparateur `;`, types numériques, dates | Rejet en quarantaine avec motif, jamais de conversion hasardeuse |
| Valeurs manquantes | Seuil, PMP, délai, disponibilité | Signalement ; calculs dépendants marqués « non calculable » |
| Stocks négatifs | `stock_physique < 0` ou `stock_reserve < 0` | Signalement critique, ligne exclue des calculs de couverture |
| Incohérences | `stock_reserve > stock_physique`, seuil > stock | Signalement, règle de priorité affichée (disponible borné à 0) |
| Doublons | Même référence/magasin, même ligne fournisseur | Regroupement documenté (quantités cumulées) |
| Libellés hétérogènes | « Plaq. AV » / « Jeu plaquettes frein avant » | Normalisation typographique + rapprochement sur le référentiel d'équivalences, rapprochement visible dans le rapport |
| Références orphelines | Pièce citée dans un fichier, absente des autres | Signalement, traitement explicite (exclue de la cascade avec mention) |

Le rapport liste aussi les **rapprochements de libellés** (chaque libellé
regroupé renvoie vers ses variantes d'origine) et le décompte par fichier
(lignes lues, lignes en quarantaine).

### Jeu de démonstration de secours (§6.2)

Le générateur (`src/data/generateur.ts`, `npm run db:samples`) produit un jeu
**fictif identifié comme tel** (marqué `demo-fictif` dans `import_meta`),
conforme aux 5 schémas : 3 magasins, pièces auto/moto, historique cohérent sur
27 mois, anomalies volontaires maîtrisées (prix manquant dans le catalogue,
référence orpheline). Même schéma que les CSV réels : le basculement mercredi
ne demande aucune refonte.

## Conformité (§8)

1. **Une personne décide** : aucune commande ni aucun transfert sans validation
   humaine (`POST /api/validations/decision`), journalisée (qui, quand, quoi).
2. **Aucune invention** : tout chiffre affiché sort d'un calcul sur les données
   (« non calculable » explicitement signalé, jamais de zéro silencieux).
3. **Des données maîtrisées** : plateforme et SDK Oreus uniquement
   (`src/ai/oreus.ts` isolé pour la réversibilité), aucun envoi vers une autre IA.
4. **La transparence** : chaque recommandation affiche la date des données, ses
   sources et son calcul.

## Variables d'environnement

| Variable | Rôle | Exemple |
| --- | --- | --- |
| `DATABASE_URL` | Chaîne de connexion PostgreSQL | `postgres://stockia:stockia@localhost:5432/stockia` |
| `PORT` | Port du serveur Express | `3000` |
| `CSV_DIR` | Dossier des 5 CSV du sujet (hors dépôt) | `./data` |
| `CORS_ORIGIN` | Origine autorisée du front | `http://localhost:5173` |
| `DATA_SOURCE` | `auto` (PostgreSQL → CSV), `csv`, `postgres` | `auto` |
| `FALLBACK_DATE_DONNEES` | Date de secours si les CSV n'en portent pas | `2026-12-15` |
| `OREUS_API_KEY` | Clé API Bearer de l'Oreus Inference API | (secret, `.env` uniquement) |
| `OREUS_AGENT` | Agent Oreus (nom lisible résolu via `GET /models`, ou id complet). Renseigné = mode agent : ses instructions sont côté Oreus, le backend n'envoie pas de message `system`. Vide = mode modèle brut. | (vide) |
| `OREUS_MODEL` | Modèle appelé (mode modèle brut, quand `OREUS_AGENT` est vide) | `mon-modele-agno` |
| `OREUS_API_BASE` | URL de base de l'Inference API | `https://app.oreus.ai/api/v1/external/inference` |
| `OREUS_EXTRA_AI_TOKEN` | Opt-in extra AI tokens (`true`/`false`) | `false` |

Aucun secret n'est commité : `.env` est ignoré, seul `.env.example` est versionné.
