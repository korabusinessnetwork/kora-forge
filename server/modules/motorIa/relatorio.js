import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { agregarLogs } from '../../../shared/ia/relatorio.js';
import { ErroForge } from '../../lib/erro.js';

// Relatório do motor de IA (ADR-013): o que o agente fez, as chamadas de API e os erros que se
// repetem. Os números vêm dos logs gravados; o texto do relatório é gerado por motor-ia/relatorio.py.
const MOTOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'motor-ia');
const LIMITE_LINHAS = 20000;

function lerJsonl(arquivo) {
  try {
    return fs.readFileSync(arquivo, 'utf8').split('\n').slice(-LIMITE_LINHAS).flatMap((l) => {
      try {
        return l.trim() ? [JSON.parse(l)] : [];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

function inicioPeriodo(periodo, agora) {
  if (periodo === 'mes') return Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1);
  if (periodo === '30d') return agora.getTime() - 30 * 24 * 60 * 60 * 1000;
  return null;
}

async function agregarUsoTokens(arquivo, periodo, agora) {
  const total = {
    tokensEntrada: 0,
    tokensSaida: 0,
    chamadasTotal: 0,
    chamadasComUso: 0,
    chamadasIncompletas: 0,
    linhasInvalidas: 0,
  };
  if (!fs.existsSync(arquivo)) return total;

  const inicio = inicioPeriodo(periodo, agora);
  const linhas = createInterface({
    input: fs.createReadStream(arquivo, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });

  for await (const linha of linhas) {
    if (!linha.trim()) continue;
    let chamada;
    try {
      chamada = JSON.parse(linha);
    } catch {
      total.linhasInvalidas += 1;
      continue;
    }

    const instante = typeof chamada?.ts === 'string' ? Date.parse(chamada.ts) : NaN;
    if (!Number.isFinite(instante)) {
      total.linhasInvalidas += 1;
      continue;
    }
    if (inicio !== null && instante < inicio) continue;

    total.chamadasTotal += 1;
    const entradaValida = Number.isSafeInteger(chamada.tokens_in) && chamada.tokens_in >= 0;
    const saidaValida = Number.isSafeInteger(chamada.tokens_out) && chamada.tokens_out >= 0;
    if (entradaValida) total.tokensEntrada += chamada.tokens_in;
    if (saidaValida) total.tokensSaida += chamada.tokens_out;
    if (entradaValida && saidaValida) total.chamadasComUso += 1;
    else total.chamadasIncompletas += 1;
  }

  return total;
}

const lerTexto = (arquivo) => {
  try {
    return fs.readFileSync(arquivo, 'utf8');
  } catch {
    return null;
  }
};

export function criarServicoRelatorioIa({ caminhos, acessoIa, vault = null, spawnImpl = spawn, timeoutMs = 300000, agora = () => new Date() }) {
  const logs = path.join(caminhos.iaHome, 'logs');

  function obter() {
    return {
      ...agregarLogs({ proxy: lerJsonl(path.join(logs, 'proxy.jsonl')), acoes: lerJsonl(path.join(logs, 'acoes.jsonl')) }),
      relatorio: lerTexto(path.join(logs, 'RELATORIO.md')),
      resumo: lerTexto(path.join(logs, 'RESUMO.md')),
    };
  }

  function obterUsoTokens(periodo = 'mes') {
    return agregarUsoTokens(path.join(logs, 'proxy.jsonl'), periodo, agora());
  }

  function gerar() {
    if (!fs.existsSync(caminhos.python)) {
      throw new ErroForge('FORGE_TOOL_MISSING', 'O motor de IA não está instalado. Rode "npm run ia:instalar".', { ferramentas: [{ nome: 'python', versao: null }] });
    }
    const acesso = acessoIa();
    const env = {
      ...process.env,
      IA_HOME: caminhos.iaHome,
      IA_RUNTIME: caminhos.runtime,
      PYTHONIOENCODING: 'utf-8',
      ...(vault ? { IA_VAULT: vault } : {}),
      ...(acesso ? { IA_PROXY_URL: acesso.url, LITELLM_MASTER_KEY: acesso.chave } : {}),
    };
    // Com o motor ligado, a IA analisa os erros repetidos e grava lições; sem ele, só os números.
    const args = [path.join(MOTOR, 'relatorio.py'), ...(acesso ? ['--analisar'] : [])];
    return new Promise((resolver) => {
      let p;
      try {
        p = spawnImpl(caminhos.python, args, { env, shell: false, stdio: 'ignore', windowsHide: true, timeout: timeoutMs });
      } catch {
        resolver(obter());
        return;
      }
      p.on?.('exit', () => resolver(obter()));
      p.on?.('error', () => resolver(obter()));
    });
  }

  return { obter, obterUsoTokens, gerar };
}
