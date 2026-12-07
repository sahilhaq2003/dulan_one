FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/domain/package.json packages/domain/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY database/legacy-migration/package.json database/legacy-migration/
RUN if [ -f package-lock.json ]; then npm ci --workspaces --include-workspace-root; else npm install --workspaces --include-workspace-root; fi
COPY packages packages
COPY frontend frontend
RUN npm run build -w @dulan/frontend

FROM nginx:1.27-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
