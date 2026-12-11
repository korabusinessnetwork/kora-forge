import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { abrirNoBrowser } from '../server/lib/abrirNoBrowser.js';
import { resolverExecutavel } from '../server/lib/binarios.js';
import { matarArvore, opcoesDeGrupo } from '../server/lib/arvore.js';

export const HOSTA = '127.0.0.1';
export const PORTA_FRONT = 5173;
export const ARQUIVO_REINICIO = 'reiniciar';
const TEMPO_LIMITE_DETECCAO_MS = 2000;

export function lerEnvLocal(raiz = process.cwd()) {
  const arquivo = path.join(raiz, '.env.local');
  if (!fs.existsSync(arquivo)) return {};

  const env = {};
  for (const linhaBruta of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
    const linha = linhaBruta.trim();
    if (!linha || linha.startsWith('#')) continue;
    const separador = linha.indexOf('=');
    if (separador <= 0) continue;
    let valor = linha.slice(separador + 1).trim();
    const aspas = (valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"));
    if (aspas && valor.length >= 2) valor = valor.slice(1, -1);
    env[linha.slice(0, separador).trim()] = valor;
  }
  return env;
}

export function lerConfiguracao(opcoes = {}) {
  const raiz = opcoes.raiz || process.cwd();
  const env = { ...lerEnvLocal(raiz), ...process.env, ...opcoes.env };
  const porta = Number(env.FORGE_PORT || 7337);
  const portaApi = Number.isInteger(porta) && porta >= 1024 && porta <= 65535 ? porta : 7337;
  const home = env.FORGE_HOME
    ? env.FORGE_HOME.replace(/^~(?=[/\\]|$)/, os.homedir())
    : path.join(os.homedir(), '.kora-forge');
  return {
    portaApi,
    home,
    abrirBrowser: env.FORGE_ABRIR_BROWSER !== 'off',
  };
}

export function portaOcupada(porta, opcoes = {}) {
  const conectar = opcoes.conectar || net.connect;
  return new Promise((resolver) => {
    const soquete = conectar({ host: HOSTA, port: porta });
    let decidido = false;
    const concluir = (ocupada) => {
      if (decidido) return;
      decidido = true;
      soquete.destroy?.();
      resolver(ocupada);
    };
    soquete.once('connect', () => concluir(true));
    soquete.once('error', () => concluir(false));
  });
}

function normalizarTexto(texto) {
  return typeof texto === 'string' ? texto : '';
}

export function ehFrontDoForge(html) {
  const texto = normalizarTexto(html);
  return texto.includes('<title>KORA FORGE</title>') && texto.includes('/src/main.jsx');
}

export async function ehApiDoForge(portaApi, token, opcoes = {}) {
  const fetchImpl = opcoes.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') return false;

  try {
    const resposta = await fetchImpl(`http://127.0.0.1:${portaApi}/api/health`, {
      headers: {
        'x-forge-token': token,
        Origin: 'http://127.0.0.1:5173',
      },
      signal: AbortSignal.timeout(TEMPO_LIMITE_DETECCAO_MS),
    });
    if (!resposta.ok) return false;
    const corpo = await resposta.json();
    return corpo?.error === null
      && typeof corpo?.data?.versao === 'string'
      && typeof corpo?.data?.workspace === 'object';
  } catch {
    return false;
  }
}

export async function lerInstancia(opcoes = {}) {
  const config = opcoes.config || lerConfiguracao();
  const fetchImpl = opcoes.fetchImpl || globalThis.fetch;
  let token = '';
  try {
    token = fs.readFileSync(path.join(config.home, 'session.key'), 'utf8').trim();
  } catch {
    token = '';
  }

  let html = '';
  try {
    const resposta = await fetchImpl(`http://127.0.0.1:${PORTA_FRONT}/`, {
      signal: AbortSignal.timeout(TEMPO_LIMITE_DETECCAO_MS),
    });
    if (resposta.ok) html = await resposta.text();
  } catch {
    html = '';
  }

  const front = ehFrontDoForge(html);
  const api = token && await ehApiDoForge(config.portaApi, token, { fetchImpl });
  return { config, token, front, api };
}

export function montarDiagnostico(instancia, ocupacoes) {
  if (instancia.api && instancia.front) return { tipo: 'ativa', instancia };
  if (ocupacoes.front && ocupacoes.api) return { tipo: 'outras-duas', instancia };
  if (ocupacoes.front) return { tipo: 'front-ocupado', instancia };
  if (ocupacoes.api) return { tipo: 'api-ocupada', instancia };
  if (instancia.api || instancia.front) return { tipo: 'parcial', instancia };
  return { tipo: 'livre', instancia };
}

export async function esperarPortasLivres(config, opcoes = {}) {
  const timeoutMs = opcoes.timeoutMs ?? 30_000;
  const intervaloMs = opcoes.intervaloMs ?? 250;
  const opcoesPorta = opcoes.porta || opcoes;
  const limite = Date.now() + timeoutMs;
  while (Date.now() <= limite) {
    const [front, api] = await Promise.all([
      portaOcupada(PORTA_FRONT, opcoesPorta),
      portaOcupada(config.portaApi, opcoesPorta),
    ]);
    if (!front && !api) return true;
    await new Promise((resolver) => setTimeout(resolver, intervaloMs));
  }
  return false;
}

function apagarMarcador(caminho) {
  try {
    fs.rmSync(caminho, { force: true });
  } catch (erro) {
    throw new Error(`Não foi possível limpar o pedido de reinício: ${erro.message}`, { cause: erro });
  }
}

export function supervisionarForge(config, opcoes = {}) {
  const spawnImpl = opcoes.spawnImpl || spawn;
  const matar = opcoes.matar || matarArvore;
  const arquivoReinicio = path.join(config.home, 'autoforge', ARQUIVO_REINICIO);
  const raiz = opcoes.raiz || process.cwd();
  const intervaloMs = opcoes.intervaloMs ?? 250;
  let encerrando = false;
  let reinicioSolicitado = false;
  let processoAtual = null;
  let temporizador = null;

  const iniciarGrupo = () => new Promise((resolver) => {
    const executavel = resolverExecutavel('npm');
    processoAtual = spawnImpl(executavel.arquivo, [...executavel.prefixo, 'run', 'forge:processos'], {
      cwd: raiz,
      env: { ...process.env, KORA_FORGE_SUPERVISOR: '1' },
      shell: false,
      stdio: 'inherit',
      ...opcoesDeGrupo(),
    });

    temporizador = setInterval(() => {
      if (!fs.existsSync(arquivoReinicio)) return;
      reinicioSolicitado = true;
      clearInterval(temporizador);
      temporizador = null;
    }, intervaloMs);

    processoAtual.once('error', (erro) => {
      if (temporizador) clearInterval(temporizador);
      temporizador = null;
      console.error(`FORGE_START_FAILED: não foi possível iniciar o Forge: ${erro.message}`);
      resolver({ codigo: 1, sinal: null });
    });
    processoAtual.once('exit', (codigo, sinal) => {
      if (temporizador) clearInterval(temporizador);
      temporizador = null;
      if (fs.existsSync(arquivoReinicio)) reinicioSolicitado = true;
      resolver({ codigo, sinal });
    });
  });

  const aoSinal = () => {
    encerrando = true;
    if (temporizador) clearInterval(temporizador);
    if (processoAtual) matar(processoAtual);
  };
  process.once('SIGINT', aoSinal);
  process.once('SIGTERM', aoSinal);

  const executarLoop = async () => {
    try {
      apagarMarcador(arquivoReinicio);
      while (!encerrando) {
        const resultado = await iniciarGrupo();
        if (encerrando) return 1;
        if (!reinicioSolicitado) {
          process.exitCode = resultado.sinal ? 1 : resultado.codigo ?? 1;
          return process.exitCode;
        }

        reinicioSolicitado = false;
        apagarMarcador(arquivoReinicio);
        const portasLivres = await esperarPortasLivres(config, opcoes);
        if (!portasLivres) {
          console.error('FORGE_RESTART_FAILED: as portas não liberaram após encerrar a instância. Execute npm run forge manualmente.');
          process.exitCode = 1;
          return 1;
        }
      }
      return 1;
    } finally {
      process.removeListener('SIGINT', aoSinal);
      process.removeListener('SIGTERM', aoSinal);
    }
  };

  return executarLoop();
}

export async function executar(opcoes = {}) {
  const instancia = await lerInstancia(opcoes);
  const ocupacoes = {
    front: await portaOcupada(PORTA_FRONT, opcoes.porta),
    api: await portaOcupada(instancia.config.portaApi, opcoes.porta),
  };
  const diagnostico = montarDiagnostico(instancia, ocupacoes);

  if (diagnostico.tipo === 'ativa') {
    const url = `http://127.0.0.1:${PORTA_FRONT}/#token=${instancia.token}`;
    console.log('O KORA FORGE já está ativo.');
    console.log(`Abra: ${url}`);
    if (instancia.config.abrirBrowser) {
      abrirNoBrowser(url, { home: instancia.config.home });
    }
    return 0;
  }

  if (diagnostico.tipo === 'front-ocupado') {
    console.error(`FORGE_FRONT_IN_USE: a porta 5173 já está ocupada por outro processo.`);
    console.error('Feche esse processo antes de executar npm run forge.');
    return 1;
  }
  if (diagnostico.tipo === 'api-ocupada') {
    console.error(`FORGE_PORT_IN_USE: a porta ${instancia.config.portaApi} já está ocupada por outro processo.`);
    console.error('Feche esse processo ou altere FORGE_PORT em .env.local.');
    return 1;
  }
  if (diagnostico.tipo === 'outras-duas') {
    console.error('FORGE_PORTS_IN_USE: as portas 5173 e ' + instancia.config.portaApi + ' estão ocupadas por processos diferentes do Forge ativo.');
    console.error('Feche esses processos antes de executar npm run forge.');
    return 1;
  }
  if (diagnostico.tipo === 'parcial') {
    console.error('FORGE_PARTIAL_START: apenas parte do Forge está ativa.');
    console.error('Feche a instância parcial e execute npm run forge novamente.');
    return 1;
  }

  return supervisionarForge(instancia.config, opcoes);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const codigo = await executar();
  if (codigo !== null) process.exitCode = codigo;
}
