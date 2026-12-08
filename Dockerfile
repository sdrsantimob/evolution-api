FROM node:24-alpine AS builder

RUN apk update && \
    apk add --no-cache git ffmpeg wget curl bash openssl

LABEL version="2.3.1" description="Api to control whatsapp features through http requests." 
LABEL maintainer="Davidson Gomes" git="https://github.com/DavidsonGomes"
LABEL contact="contato@evolution-api.com"

WORKDIR /evolution

COPY ./package*.json ./
COPY ./tsconfig.json ./
COPY ./tsup.config.ts ./

RUN npm ci --silent

COPY ./src ./src
COPY ./public ./public
COPY ./prisma ./prisma
COPY ./manager ./manager
COPY ./runWithProvider.js ./

COPY ./Docker ./Docker

RUN chmod +x ./Docker/scripts/* && dos2unix ./Docker/scripts/*

# Sem .env na imagem (SEG-129): o provedor do banco vai explícito, como o .env de exemplo dizia.
RUN DOCKER_ENV=true DATABASE_PROVIDER=postgresql ./Docker/scripts/generate_database.sh

RUN npm run build

FROM node:24-alpine AS final

RUN apk update && \
    apk add tzdata ffmpeg bash openssl

ENV TZ=America/Sao_Paulo
ENV DOCKER_ENV=true

WORKDIR /evolution

COPY --from=builder /evolution/package.json ./package.json
COPY --from=builder /evolution/package-lock.json ./package-lock.json

COPY --from=builder /evolution/node_modules ./node_modules
COPY --from=builder /evolution/dist ./dist
COPY --from=builder /evolution/prisma ./prisma
COPY --from=builder /evolution/manager ./manager
COPY --from=builder /evolution/public ./public
COPY --from=builder /evolution/Docker ./Docker
COPY --from=builder /evolution/runWithProvider.js ./runWithProvider.js
COPY --from=builder /evolution/tsup.config.ts ./tsup.config.ts

ENV DOCKER_ENV=true

# Padrões de operação sem segredo (SEG-129): carregados pelo dotenv, que não
# sobrescreve o que o serviço define. A imagem não leva o .env de exemplo.
ENV DOTENV_CONFIG_PATH=/evolution/Docker/padroes-imagem.conf

EXPOSE 8080

# Sem chave própria (AUTHENTICATION_API_KEY), o contêiner recusa subir.
ENTRYPOINT ["/bin/bash", "-c", "./Docker/scripts/conferir_chave.sh && export NODE_OPTIONS=\"--require dotenv/config ${NODE_OPTIONS:-}\" && . ./Docker/scripts/deploy_database.sh && npm run start:prod" ]
