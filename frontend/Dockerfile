# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Build-time settings (src/vite-env.d.ts, docs/deployment/environment-variables.md). Vite inlines
# them into the public bundle, so none may be a secret. Empty: the feature stays off (the Hora
# link defaults to hora.vanshavali.app; any non-HTTPS value such as "off" switches it off).
# Public companion app URL; operators can override or disable it at build time.
ARG VITE_HORA_URL=https://hora.vanshavali.app
ARG VITE_DONATION_LINK_10=""
ARG VITE_DONATION_LINK_50=""
ARG VITE_DONATION_LINK_100=""
ARG VITE_DONATION_LINK_1000=""
ARG VITE_DONATION_LINK_10000=""
ARG VITE_DONATION_LINK_CUSTOM=""
ARG VITE_PRIVACY_CONTACT_EMAIL=""
ARG VITE_MAP_TILE_URL=""
ARG VITE_MAP_TILE_ATTRIBUTION=""
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-security-headers.conf /etc/nginx/snippets/vsh-security-headers.conf
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 8080
