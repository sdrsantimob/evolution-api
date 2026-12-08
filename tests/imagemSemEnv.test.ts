// SEG-129, item 1.12: a imagem não leva o .env de exemplo e o contêiner recusa
// subir sem chave própria. O teste lê os arquivos do repositório e roda a trava
// de partida com chaves de teste (nunca uma chave real).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const raiz = join(__dirname, '..');
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), 'utf8');

const RETIRADAS = [
  'AUTHENTICATION_API_KEY',
  'DATABASE_CONNECTION_URI',
  'METRICS_PASSWORD',
  'CHATWOOT_IMPORT_DATABASE_CONNECTION_URI',
];

const linhasAtivas = (texto: string) =>
  texto
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

test('Dockerfile não copia arquivo .env para a imagem', () => {
  const dockerfile = ler('Dockerfile');
  assert.doesNotMatch(dockerfile, /^\s*COPY[^\n]*\.env(\.example)?\s+\S*\.env\b/m);
  assert.doesNotMatch(dockerfile, /^\s*COPY --from=builder \/evolution\/\.env\b/m);
  assert.match(ler('.dockerignore'), /^\.env$/m);
});

test('a partida confere a chave antes de qualquer outro passo', () => {
  const dockerfile = ler('Dockerfile');
  const entrada = dockerfile.split('\n').find((l) => l.startsWith('ENTRYPOINT')) || '';
  assert.match(entrada, /^ENTRYPOINT \["\/bin\/bash", "-c", "\.\/Docker\/scripts\/conferir_chave\.sh && /);
  assert.match(dockerfile, /^ENV DOTENV_CONFIG_PATH=\/evolution\/Docker\/padroes-imagem\.conf$/m);
});

test('padrões da imagem = .env.example sem a chave e sem as credenciais de exemplo', () => {
  const exemplo = linhasAtivas(ler('.env.example')).filter((l) => !RETIRADAS.some((k) => l.startsWith(k + '=')));
  const padroes = linhasAtivas(ler('Docker/padroes-imagem.conf'));
  assert.deepEqual(padroes, exemplo);
  for (const k of RETIRADAS) {
    assert.ok(!padroes.some((l) => l.startsWith(k + '=')), `${k} não pode estar nos padrões da imagem`);
  }
});

function partida(chave: string | undefined) {
  const env: Record<string, string> = { PATH: process.env.PATH || '' };
  if (chave !== undefined) env.AUTHENTICATION_API_KEY = chave;
  return spawnSync('bash', [join(raiz, 'Docker/scripts/conferir_chave.sh')], { env, encoding: 'utf8' });
}

const chaveDoExemplo = () =>
  (linhasAtivas(ler('.env.example')).find((l) => l.startsWith('AUTHENTICATION_API_KEY=')) || '').split('=')[1];

test('sem chave, chave vazia ou chave pública: recusa subir', () => {
  for (const chave of [undefined, '', '   ', chaveDoExemplo(), 'BQYHJGJHJ']) {
    const r = partida(chave);
    assert.notEqual(r.status, 0, 'a partida devia ser recusada');
    assert.match(r.stderr, /Conector recusado/);
  }
});

test('chave própria: segue a partida, sem imprimir a chave', () => {
  const chave = 'teste-chave-propria-' + Date.now();
  const r = partida(chave);
  assert.equal(r.status, 0);
  assert.ok(!r.stdout.includes(chave) && !r.stderr.includes(chave));
});
