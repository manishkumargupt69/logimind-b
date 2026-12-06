FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY package.json ./
RUN npm install --no-package-lock --no-audit --no-fund

COPY angular.json tsconfig.json tsconfig.app.json tailwind.config.js ./
COPY src ./src
COPY public ./public

ENV CI=true
ENV NODE_OPTIONS="--max-old-space-size=4096"
RUN npx ng build --configuration production --base-href=/logimind/

FROM nginx:1.27-alpine

RUN rm -rf /usr/share/nginx/html/*
COPY --from=builder /app/dist/tms/browser /usr/share/nginx/html/logimind

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
