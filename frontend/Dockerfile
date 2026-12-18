# STOCK-IA — image du front (React + Vite → nginx statique)
FROM node:20-alpine AS build
WORKDIR /app

# Dépendances d'abord (cache de couche)
COPY package*.json ./
RUN npm ci --no-audit --no-fund

# Sources, puis build de production (tsc --noEmit && vite build)
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
# Configuration : SPA fallback (toute route inconnue → index.html) + gzip.
# /api est routé par l'ingress (nginx principal) directement vers le service
# api : ce serveur ne sert que les fichiers statiques du build.
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
