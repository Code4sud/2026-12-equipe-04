# Équipe 04 — Hackathon IA Code4Sud × Oreus

Projet de l'équipe 04, réalisé pendant le hackathon (L'Épopée, Marseille, 16-18 décembre 2026). Organisé par Code4Sud avec Oreus, HPE, AMD et iQANTO, avec le soutien de Bpifrance.

## Le projet

STOCK-IA : approvisionnement mutualisé des pièces détachées auto et moto des garages du ministère de l'Intérieur. Une cascade d'approvisionnement en 3 niveaux (stock local → mutualisation entre magasins → fournisseurs), des alertes de rupture, des stocks dormants valorisés et un assistant en français qui n'invente aucun chiffre. Décision toujours soumise à validation humaine.

## Lancer le projet

Docker uniquement, aucune clé requise : sans clé Oreus, l'assistant répond en rédaction locale déterministe.

```bash
docker compose up -d --build     # PostgreSQL + API + front + ingress nginx
# → http://localhost:8080 (front) · http://localhost:8080/api/health
```

Aucun `.env` n'est nécessaire : l'API lit le **jeu de démonstration fictif**
généré à la volée si les 5 CSV du sujet ne sont pas présents dans `backend/data/`.
Pour brancher les vraies données : déposez les CSV dans `backend/data/`, puis
`docker compose exec api node dist/scripts/import-csv.js`. Pour activer le
rédacteur LLM Oreus : renseignez `OREUS_API_KEY` et `OREUS_MODEL` dans un
fichier `.env` à la racine (voir `backend/.env.example`), puis relancez.

Le détail (API, architecture, qualité des données, variables) est dans
[`backend/README.md`](backend/README.md).

## Publier sur le site du hackathon

1. Complétez `projet.json` (nom, pitch, description, écoles, technologies, liens).
2. Ajoutez vos captures dans `captures/` et listez-les dans `projet.json`.
3. Déposez votre vidéo de démo à la racine du dépôt, sous le nom `video.mp4`, et écrivez `"video": "video.mp4"` dans `projet.json` : elle se lit sur votre fiche. Un enregistrement d'écran de 1 à 3 minutes, en MP4 (H.264), 1080p, de moins de 50 Mo ; GitHub refuse un fichier de plus de 100 Mo.
4. Poussez sur `main` : votre fiche est mise à jour en une à deux minutes. Elle reste cachée au public jusqu'à la révélation des projets (vendredi 18 décembre à 11h30) ; d'ici là, vérifiez-la avec le lien d'aperçu épinglé dans le salon Discord de votre équipe.

Toute la doc : https://belugo.code4sud.fr/doc/

## Démo en ligne

Si votre projet est un site sans serveur, il est publié automatiquement sur GitHub Pages à chaque push :
`https://code4sud.github.io/2026-12-equipe-04/`. Reportez cette adresse dans le champ `demo` de `projet.json`.

## Licence

MIT — voir `LICENSE`.
