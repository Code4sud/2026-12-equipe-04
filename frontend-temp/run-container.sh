#!/bin/bash
# Sert le build du frontend temporaire via nginx, sur le réseau du compose,
# avec un port publié sur l'hôte (5180) pour être joignable depuis le navigateur.
ROOT=/home/archivist/Repositories/2026-12-equipe-04
OUT=$ROOT/_front_container.txt
: > "$OUT"

docker rm -f stockia-front-temp >> "$OUT" 2>&1

docker run -d --name stockia-front-temp \
  --network 2026-12-equipe-04_stockia \
  -p 5180:80 \
  -v "$ROOT/frontend-temp/dist:/usr/share/nginx/html:ro" \
  -v "$ROOT/frontend-temp/nginx.conf:/etc/nginx/conf.d/default.conf:ro" \
  nginx:1.27-alpine >> "$OUT" 2>&1
echo "run=$?" >> "$OUT"

sleep 3
curl -s -o /dev/null -w "front=%{http_code}\n" http://127.0.0.1:5180/ >> "$OUT" 2>&1
curl -s -o /dev/null -w "api_via_front=%{http_code}\n" http://127.0.0.1:5180/api/health >> "$OUT" 2>&1
docker ps --filter name=stockia-front-temp --format '{{.Names}} {{.Status}} {{.Ports}}' >> "$OUT" 2>&1
