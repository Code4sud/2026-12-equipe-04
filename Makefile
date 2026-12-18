# STOCK-IA — commandes de démarrage (§9.8)
# `make up` lance PostgreSQL + API + front + ingress nginx (setup minimal :
# aucune clé Oreus ni .env n'est nécessaire, l'assistant répond en local).

.PHONY: up down logs build restart ps health import check migrate samples test typecheck dev clean

# ── Docker (parcours développeur par défaut) ────────────────────
up:
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f --tail=100

build:
	docker compose build

restart:
	docker compose restart api

ps:
	docker compose ps

# Contrôle rapide : ingress + API + un calcul réel
health:
	@curl -s -o /dev/null -w "ingress /healthz : %{http_code}\n" http://localhost:8080/healthz
	@curl -s -o /dev/null -w "front    /        : %{http_code}\n" http://localhost:8080/
	@curl -s http://localhost:8080/api/health; echo
	@curl -s -X POST http://localhost:8080/api/cascade \
		-H 'Content-Type: application/json' \
		-d '{"magasin":"MAG_01","reference":"BATT-MOTO-12","quantite":4}' \
		| head -c 400; echo

# Contrôle un dépôt CSV avant import (§8) — n'écrit rien, sort 1 si bloquant
check:
	docker compose exec api node dist/scripts/validate-csv.js

# Importe backend/data/*.csv dans le PostgreSQL du compose (non destructif)
import:
	docker compose exec api node dist/scripts/import-csv.js
	docker compose restart api

# ── Développement local (hors Docker) ───────────────────────────
dev:
	cd backend && npm run dev

migrate:
	cd backend && npm run db:migrate

samples:
	cd backend && npm run db:samples

test:
	cd backend && npm test

typecheck:
	cd backend && npm run typecheck

# Repart de zéro : supprime le volume PostgreSQL (données importées perdues)
clean:
	docker compose down -v
	rm -rf backend/dist backend/node_modules
