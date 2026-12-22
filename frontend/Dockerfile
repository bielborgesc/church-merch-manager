# syntax=docker/dockerfile:1

# --- build: the PWA, talking to the API on the same address (/api) ---------------
FROM node:22.22.1-alpine3.22 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV VITE_API_URL="" VITE_API_MOCK=false
RUN npm run build && rm -f dist/mockServiceWorker.js

# --- runtime: nginx without root, serving the app and proxying /api --------------
FROM nginxinc/nginx-unprivileged:1.30.0-alpine
# The image renders /etc/nginx/templates/*.template into /etc/nginx/conf.d at start.
COPY nginx/ /etc/nginx/templates/
COPY --from=build /app/dist /usr/share/nginx/html
# Defaults: only the local host is a trusted proxy, and no Turnstile in the CSP.
ENV TRUSTED_PROXY=127.0.0.1/32 CSP_TURNSTILE=""
EXPOSE 8080
