# syntax=docker/dockerfile:1

# --- build: all dependencies, Prisma client and the compiled app -----------------
FROM node:22.22.1-alpine3.22 AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci
COPY . .
RUN npm run build

# --- migrate: runs `prisma migrate deploy` once, then exits ------------------------
FROM build AS migrate
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

# --- runtime: production dependencies and dist only, as the unprivileged user -----
FROM node:22.22.1-alpine3.22 AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
# Scripts are skipped: the Prisma client is already compiled into dist.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist ./dist
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
