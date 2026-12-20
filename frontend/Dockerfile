# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Public companion app URL; operators can override or disable it at build time.
ARG VITE_HORA_URL=https://hora.vanshavali.app
ENV VITE_HORA_URL=$VITE_HORA_URL
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-security-headers.conf /etc/nginx/snippets/vsh-security-headers.conf
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 8080
