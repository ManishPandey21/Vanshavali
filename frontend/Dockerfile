# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Public, build-time settings (docs/deployment/environment-variables.md): no secrets. An empty value
# means "not configured" and the page then says so instead of inventing an answer.
ARG VITE_SITE_URL=https://vanshavali.app
ARG VITE_OPERATOR_NAME=
ARG VITE_OPERATOR_ADDRESS=
ARG VITE_SUPPORT_EMAIL=
ARG VITE_SUPPORT_WHATSAPP=
ARG VITE_PRIVACY_CONTACT_EMAIL=
ARG VITE_GRIEVANCE_OFFICER_NAME=
ARG VITE_GRIEVANCE_EMAIL=
ARG VITE_HORA_URL=https://hora.vanshavali.app
ENV VITE_SITE_URL=$VITE_SITE_URL \
    VITE_OPERATOR_NAME=$VITE_OPERATOR_NAME \
    VITE_OPERATOR_ADDRESS=$VITE_OPERATOR_ADDRESS \
    VITE_SUPPORT_EMAIL=$VITE_SUPPORT_EMAIL \
    VITE_SUPPORT_WHATSAPP=$VITE_SUPPORT_WHATSAPP \
    VITE_PRIVACY_CONTACT_EMAIL=$VITE_PRIVACY_CONTACT_EMAIL \
    VITE_GRIEVANCE_OFFICER_NAME=$VITE_GRIEVANCE_OFFICER_NAME \
    VITE_GRIEVANCE_EMAIL=$VITE_GRIEVANCE_EMAIL \
    VITE_HORA_URL=$VITE_HORA_URL
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-security-headers.conf /etc/nginx/snippets/vsh-security-headers.conf
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 8080
