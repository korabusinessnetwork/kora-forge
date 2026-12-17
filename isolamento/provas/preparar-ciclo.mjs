// Prepara um ciclo de prova: gera chave, sessão e nomes aleatórios, grava plano.json numa pasta nova
// e monta a imagem com o agente. Nunca imprime a chave. Uso:
//   node preparar-ciclo.mjs <raizDasProvas> <isoBase> <agente> <python>
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const [, , raiz, isoBase, agente, python] = process.argv;
const aqui = path.dirname(fileURLToPath(import.meta.url));
const id = randomUUID();
const pasta = path.join(raiz, `canal-${id}`);
fs.mkdirSync(pasta);

const plano = {
  vmNome: `forge-canal-${id}`,
  sessao: `ciclo-${id}`,
  chaveHex: randomBytes(32).toString('hex'),
  pipeConsole: `forge-console-${randomUUID()}`,
  pipeCanal: `forge-canal-${randomUUID()}`,
  pasta,
  isoBase,
  isoBaseSha256: createHash('sha256').update(fs.readFileSync(isoBase)).digest('hex'),
  isoSaida: path.join(pasta, 'ciclo.iso'),
  agente,
  node: process.execPath,
  repo: path.resolve(aqui, '..', '..'),
  cliente: path.join(aqui, 'canal-serial.mjs'),
};
const arquivoPlano = path.join(pasta, 'plano.json');
fs.writeFileSync(arquivoPlano, JSON.stringify(plano), { flag: 'wx', mode: 0o600 });

const montagem = spawnSync(python, [path.join(aqui, 'montar-imagem.py'), arquivoPlano], { encoding: 'utf8', shell: false });
if (montagem.status !== 0) {
  fs.rmSync(pasta, { recursive: true, force: true });
  console.error(montagem.stderr.trim().split('\n').at(-1));
  process.exit(1);
}
console.log(JSON.stringify({ pasta, imagem: fs.statSync(plano.isoSaida).size }));
