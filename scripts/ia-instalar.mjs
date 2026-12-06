// Instala o runtime do motor de IA (ADR-013) em <FORGE_HOME>/runtime:
//   - Python portátil (via uv) + litellm[proxy], httpx e pyyaml
//   - OpenCode (binário do pacote npm opencode-ai)
// Uso:  npm run ia:instalar                      (instala o que faltar)
//       npm run ia:instalar -- --forcar          (reinstala tudo)
//       npm run ia:instalar -- --copiar-de <pasta-runtime>   (reaproveita um runtime já pronto,
//                                                  por exemplo o runtime\ do IA Grátis)
// Sem shell e com array de argumentos (ADR-002, C3), como todo processo do Forge.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { carregarConfig } from '../server/config.js';
import { resolverExecutavel } from '../server/lib/binarios.js';
import { caminhosRuntime, estadoRuntime, escolherPastaPython } from '../server/modules/motorIa/runtime.js';

const VERSAO_PYTHON = '3.11.15';
const PACOTES_PYTHON = ['litellm[proxy]==1.110.2', 'httpx', 'pyyaml'];
const VERSAO_OPENCODE = '1.19.6';

const args = process.argv.slice(2);
const forcar = args.includes('--forcar');
const iCopiar = args.indexOf('--copiar-de');
const copiarDe = iCopiar >= 0 ? args[iCopiar + 1] : null;

const { home } = carregarConfig({});
const c = caminhosRuntime(home);

function rodar(cmd, argumentos, opcoes = {}) {
  const { arquivo, prefixo } = resolverExecutavel(cmd);
  const r = spawnSync(arquivo, [...prefixo, ...argumentos], { stdio: 'inherit', shell: false, ...opcoes });
  if (r.error || r.status !== 0) {
    throw new Error(`falhou: ${cmd} ${argumentos.join(' ')} (${r.error?.message ?? `saída ${r.status}`})`);
  }
}

function temComando(cmd) {
  const { arquivo, prefixo } = resolverExecutavel(cmd);
  const r = spawnSync(arquivo, [...prefixo, '--version'], { stdio: 'ignore', shell: false });
  return !r.error && r.status === 0;
}

function apagar(alvo) {
  fs.rmSync(alvo, { recursive: true, force: true });
}

function copiarRuntime(origem) {
  const pyOrigem = path.join(origem, 'python');
  const ocOrigem = path.join(origem, 'opencode');
  if (!fs.existsSync(pyOrigem) || !fs.existsSync(ocOrigem)) {
    throw new Error(`a pasta ${origem} não tem python\\ e opencode\\`);
  }
  console.log(`Copiando o runtime de ${origem} ...`);
  fs.mkdirSync(c.runtime, { recursive: true });
  apagar(path.join(c.runtime, 'python'));
  apagar(path.join(c.runtime, 'opencode'));
  fs.cpSync(pyOrigem, path.join(c.runtime, 'python'), { recursive: true });
  fs.cpSync(ocOrigem, path.join(c.runtime, 'opencode'), { recursive: true });
}

function instalarPython() {
  if (!temComando('uv')) {
    throw new Error('o "uv" não está instalado. Instale com: powershell -c "irm https://astral.sh/uv/install.ps1 | iex"');
  }
  const temporaria = path.join(c.runtime, '_py');
  apagar(temporaria);
  apagar(path.join(c.runtime, 'python'));
  console.log(`Instalando o Python ${VERSAO_PYTHON} portátil ...`);
  rodar('uv', ['python', 'install', VERSAO_PYTHON, '--no-bin'], { env: { ...process.env, UV_PYTHON_INSTALL_DIR: temporaria } });
  const entradas = fs.readdirSync(temporaria, { withFileTypes: true }).map((d) => ({
    nome: d.name,
    atalho: d.isSymbolicLink() || fs.lstatSync(path.join(temporaria, d.name)).isSymbolicLink(),
  }));
  const real = escolherPastaPython(entradas);
  if (!real) throw new Error('não achei a pasta do Python instalada pelo uv');
  fs.renameSync(path.join(temporaria, real), path.join(c.runtime, 'python'));
  apagar(temporaria);
  // O uv marca o Python como "gerenciado externamente"; aqui ele é exclusivo do Forge.
  for (const marca of [path.join(c.runtime, 'python', 'Lib', 'EXTERNALLY-MANAGED'), path.join(c.runtime, 'python', 'lib', `python${VERSAO_PYTHON.split('.').slice(0, 2).join('.')}`, 'EXTERNALLY-MANAGED')]) {
    apagar(marca);
  }
  console.log('Instalando as bibliotecas do motor ...');
  rodar('uv', ['pip', 'install', '--python', c.python, '--break-system-packages', ...PACOTES_PYTHON]);
}

function instalarOpencode() {
  const temporaria = path.join(c.runtime, '_opencode-npm');
  apagar(temporaria);
  console.log(`Instalando o OpenCode ${VERSAO_OPENCODE} ...`);
  // O pacote baixa o binário no postinstall. A permissão para esse script fica declarada no
  // package.json da pasta temporária: o npm recusa --allow-scripts em instalação local.
  fs.mkdirSync(temporaria, { recursive: true });
  fs.writeFileSync(path.join(temporaria, 'package.json'), JSON.stringify({ name: 'forge-opencode', private: true, allowScripts: { 'opencode-ai': true } }));
  rodar('npm', ['install', `opencode-ai@${VERSAO_OPENCODE}`, '--no-audit', '--no-fund'], { cwd: temporaria });
  const binario = path.join(temporaria, 'node_modules', 'opencode-ai', 'bin', path.basename(c.opencode));
  if (!fs.existsSync(binario)) throw new Error('o pacote opencode-ai não trouxe o binário');
  fs.mkdirSync(path.dirname(c.opencode), { recursive: true });
  fs.copyFileSync(binario, c.opencode);
  apagar(temporaria);
}

function verificar() {
  const r1 = spawnSync(c.python, ['-c', 'import litellm, httpx, yaml; print("ok")'], { encoding: 'utf8', shell: false });
  const r2 = spawnSync(c.opencode, ['--version'], { encoding: 'utf8', shell: false });
  const okPy = r1.status === 0 && r1.stdout.includes('ok');
  const okOc = r2.status === 0;
  console.log(`Python + litellm: ${okPy ? 'ok' : 'FALHOU'}  |  OpenCode: ${okOc ? r2.stdout.trim() : 'FALHOU'}`);
  return okPy && okOc;
}

try {
  console.log(`Runtime do motor de IA em ${c.runtime}${os.EOL}`);
  if (copiarDe) {
    copiarRuntime(path.resolve(copiarDe));
  } else {
    const estado = estadoRuntime(home);
    if (forcar || !estado.python) instalarPython();
    else console.log('Python já instalado (use --forcar para reinstalar).');
    if (forcar || !estado.opencode) instalarOpencode();
    else console.log('OpenCode já instalado (use --forcar para reinstalar).');
  }
  if (!verificar()) process.exit(1);
  console.log(`${os.EOL}Pronto. Abra o Forge e cadastre as chaves na página IA.`);
} catch (erro) {
  console.error(`${os.EOL}[ia:instalar] ${erro.message}`);
  process.exit(1);
}
