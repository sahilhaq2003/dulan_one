# Multi-stage build of the API (context: repository root, for the shared domain package).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/domain/package.json packages/domain/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY database/legacy-migration/package.json database/legacy-migration/
# npm ci when a lock file is committed (recommended); npm install otherwise.
RUN if [ -f package-lock.json ]; then npm ci --workspaces --include-workspace-root; else npm install --workspaces --include-workspace-root; fi && mkdir -p backend/node_modules
COPY packages packages
COPY backend backend
COPY scripts scripts
RUN npm run prisma:generate -w @dulan/backend && npm run build:fast -w @dulan/backend

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/backend/node_modules backend/node_modules
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/prisma backend/prisma
COPY --from=build /app/backend/package.json backend/
RUN mkdir -p /data/storage && chown -R node:node /data/storage
WORKDIR /app/backend
USER node
EXPOSE 4000
CMD ["node", "dist/server.js"]
