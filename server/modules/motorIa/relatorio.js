import fs from 'node:fs';
import path from 'node:path';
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

const lerTexto = (arquivo) => {
  try {
    return fs.readFileSync(arquivo, 'utf8');
  } catch {
    return null;
  }
};

export function criarServicoRelatorioIa({ caminhos, acessoIa, vault = null, spawnImpl = spawn, timeoutMs = 300000 }) {
  const logs = path.join(caminhos.iaHome, 'logs');

  function obter() {
    return {
      ...agregarLogs({ proxy: lerJsonl(path.join(logs, 'proxy.jsonl')), acoes: lerJsonl(path.join(logs, 'acoes.jsonl')) }),
      relatorio: lerTexto(path.join(logs, 'RELATORIO.md')),
      resumo: lerTexto(path.join(logs, 'RESUMO.md')),
    };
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

  return { obter, gerar };
}
