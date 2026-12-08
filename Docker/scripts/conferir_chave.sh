#!/bin/bash
# Recusa a partida do conector sem chave da API própria (SEG-129, item 1.12).
#
# Sem esta trava, um contêiner sem AUTHENTICATION_API_KEY subia com a chave do
# .env de exemplo (pública no repositório) ou com a chave fixa do código.
# Recusa: chave ausente, vazia ou igual a uma dessas chaves públicas.
# As chaves públicas ficam aqui só como impressão digital (sha256), nunca o texto.
# O valor da chave nunca é impresso.

CHAVES_PUBLICAS_SHA256=(
  52a8db81739d42fa20348b648053c582902105ae3ca05024fbc58ad7c1605a93 # .env.example
  d609862eb4ac07348cf4b3cec7f6d17145a86872f20a5a2cda0b32dd358a6509 # padrão de src/config/env.config.ts
)

chave="${AUTHENTICATION_API_KEY:-}"
sem_espacos="$(printf '%s' "$chave" | tr -d '[:space:]')"

if [ -z "$sem_espacos" ]; then
  echo "🛑 Conector recusado: AUTHENTICATION_API_KEY ausente ou vazia. Defina a chave própria nas variáveis do serviço." >&2
  exit 1
fi

digital="$(printf '%s' "$chave" | sha256sum | cut -d' ' -f1)"
for publica in "${CHAVES_PUBLICAS_SHA256[@]}"; do
  if [ "$digital" = "$publica" ]; then
    echo "🛑 Conector recusado: AUTHENTICATION_API_KEY é uma chave pública de exemplo. Defina uma chave própria nas variáveis do serviço." >&2
    exit 1
  fi
done

echo "Chave da API presente e própria."
