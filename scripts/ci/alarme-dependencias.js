#!/usr/bin/env node
'use strict';

// ============================================================================
// alarme-dependencias.js — dependência com falha conhecida barra o PR.
// [SEG-33] · [SEG-123] · CHK-SEG-053/055/085 da lista oficial de checagem.
// ----------------------------------------------------------------------------
// Origem: falha "React2Shell" (CVE-2025-55182, nota 10, dez/2025). Não havia
// configuração que protegesse: a única defesa era SABER que a versão em uso
// tinha falha e atualizar rápido. Este passo é esse aviso, em todo PR e todo
// dia (workflow `dependencias-diario.yml`).
//
// Regra (modelo aprovado pelo Samuel no chat em 10/12/2026: "segue seu modelo
// proposto de correcao, pode produzir"; o modelo dizia "falha grave ou crítica
// barra o PR"):
//   • alta ou crítica  → EXIT 1 (barra), com a lista do que corrigir;
//   • média ou baixa   → aviso no resumo, não barra;
//   • não conseguiu conferir (registro fora do ar, resposta estranha) depois de
//     3 tentativas → EXIT 1: trava que não julga RECUSA, nunca passa calada.
//
// Só lê o package-lock.json e pergunta ao registro público do npm (`npm audit`).
// Não instala nada, não lê segredo, não toca banco.
//
// Cópia idêntica em `santimob-atende` (scripts/*.cjs), `site-santimob` (scripts/*.js) e
// `evolution-api` (scripts/ci/*.js, o conector de WhatsApp). Mudou aqui, muda lá.
// ============================================================================

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const BARRA = new Set(['high', 'critical']);
const NOME = { critical: 'crítica', high: 'alta', moderate: 'média', low: 'baixa', info: 'informativa' };

// Decisão pura, testável: recebe o JSON do `npm audit --json`.
function julgar(relatorio) {
  const total = relatorio && relatorio.metadata && relatorio.metadata.vulnerabilities;
  if (!total || typeof total !== 'object') {
    return { estado: 'sem-resposta', barra: true, itens: [] };
  }
  const itens = Object.values(relatorio.vulnerabilities || {}).map((v) => ({
    pacote: v.name,
    gravidade: v.severity,
    versoes: v.range || '',
    correcao: v.fixAvailable === true ? 'sim'
      : (v.fixAvailable && v.fixAvailable.name ? `${v.fixAvailable.name}@${v.fixAvailable.version}` : 'sem correção publicada'),
    avisos: (v.via || []).filter((x) => x && typeof x === 'object').map((x) => x.url).filter(Boolean),
  }));
  const graves = itens.filter((i) => BARRA.has(i.gravidade));
  return {
    estado: graves.length ? 'barra' : (itens.length ? 'aviso' : 'limpo'),
    barra: graves.length > 0,
    contagem: total,
    itens,
  };
}

function rodarAudit() {
  try {
    return execFileSync('npm', ['audit', '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    // `npm audit` sai com 1 quando acha falha: o JSON vem no stdout mesmo assim.
    return err.stdout || '';
  }
}

function esperar(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function resumo(texto) {
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto + '\n');
}

function main() {
  let veredito;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    let json = null;
    try { json = JSON.parse(rodarAudit()); } catch { json = null; }
    veredito = julgar(json);
    if (veredito.estado !== 'sem-resposta') break;
    console.log(`tentativa ${tentativa}: o registro do npm não respondeu direito`);
    if (tentativa < 3) esperar(10000);
  }

  if (veredito.estado === 'sem-resposta') {
    console.log('::error::Não consegui conferir as dependências (npm audit sem resposta válida em 3 tentativas). Trava que não julga recusa: rode de novo.');
    resumo('### Dependências: ❌ não conferido (registro do npm sem resposta)');
    process.exit(1);
  }

  const ordem = Object.keys(NOME);
  const linhas = veredito.itens
    .sort((a, b) => ordem.indexOf(a.gravidade) - ordem.indexOf(b.gravidade))
    .map((i) => `| ${i.pacote} | ${NOME[i.gravidade] || i.gravidade} | ${i.versoes} | ${i.correcao} | ${i.avisos.slice(0, 2).join(' ')} |`);

  if (veredito.estado === 'limpo') {
    console.log('Dependências: nenhuma falha conhecida.');
    resumo('### Dependências: ✅ nenhuma falha conhecida');
    return;
  }

  const cabecalho = ['| Pacote | Gravidade | Versões com falha | Correção | Aviso |', '|---|---|---|---|---|'];
  if (veredito.barra) {
    for (const i of veredito.itens.filter((x) => BARRA.has(x.gravidade))) {
      console.log(`::error::Dependência com falha ${NOME[i.gravidade]}: ${i.pacote} (${i.versoes}) — correção: ${i.correcao}`);
    }
    resumo(['### Dependências: ❌ falha alta ou crítica — atualize antes do merge', '', 'Prazo (lista oficial, CHK-SEG-087): crítica no mesmo dia; alta em até 7 dias.', '', ...cabecalho, ...linhas].join('\n'));
    process.exit(1);
  }
  for (const i of veredito.itens) {
    console.log(`::warning::Dependência com falha ${NOME[i.gravidade] || i.gravidade}: ${i.pacote} (${i.versoes})`);
  }
  resumo(['### Dependências: ⚠️ só falha média ou baixa (não barra)', '', ...cabecalho, ...linhas].join('\n'));
}

if (require.main === module) main();

module.exports = { julgar };
