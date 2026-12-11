import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parar as pararArvore } from '../../lib/processo.js';
import { ambienteDasChaves, PROVEDORES_IA } from './conexoes.js';
import { caminhosRuntime } from './runtime.js';

// Motor de IA como processo auxiliar, uma capacidade própria do Forge (ADR-010, ADR-013):
// CP-1 o binário é o Python do runtime, caminho fixo em código; CP-2 spawn sem shell e com array;
// CP-3 argumentos e config gerados pelo próprio Forge; CP-4 falha vira estado, nunca exceção que
// derruba o servidor; CP-5 nem ambiente (que carrega as chaves) nem saída vão para o log do Forge.
export const PORTA_MOTOR = 4000;
const MOTOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'motor-ia');

// Gera config.yaml e PLANO.md com motor-ia/gerar_config.py. Resolve com o código de saída (1 = sem chaves).
function padraoGerarConfig(python, env) {
  return new Promise((resolver) => {
    try {
      const p = spawn(python, [path.join(MOTOR, 'gerar_config.py')], { env, shell: false, stdio: 'ignore', windowsHide: true, timeout: 120000 });
      p.on('exit', (codigo) => resolver(codigo ?? 1));
      p.on('error', () => resolver(1));
    } catch {
      resolver(1);
    }
  });
}

async function padraoVerificarSaude(url) {
  try {
    const resposta = await fetch(`${url}/health/liveliness`, { signal: AbortSignal.timeout(2000) });
    return resposta.ok;
  } catch {
    return false;
  }
}

export function criarServicoMotorIa({
  db,
  home,
  cofre,
  porta = PORTA_MOTOR,
  caminhos = caminhosRuntime(home),
  vault = null,
  criarProcesso = spawn,
  gerarConfig = null,
  verificarSaude = padraoVerificarSaude,
  pararProcesso = pararArvore,
  tentativas = 120,
  esperaMs = 1000,
  registrarEvento = () => true,
}) {
  const url = `http://127.0.0.1:${porta}`;
  let processo = null;
  let estado = 'parado';
  let detalhe = null;
  let chaveProxy = null;
  let pendente = false;

  const runtimeOk = () => fs.existsSync(caminhos.python);

  function ambienteBase(chaves) {
    const env = {
      ...process.env,
      ...chaves,
      LITELLM_MASTER_KEY: chaveProxy,
      FORGE_HOME: home,
      IA_HOME: caminhos.iaHome,
      IA_RUNTIME: caminhos.runtime,
      IA_PROXY_URL: url,
      ...(vault ? { IA_VAULT: vault } : {}),
      PYTHONIOENCODING: 'utf-8',
    };
    for (const provedor of Object.values(PROVEDORES_IA)) {
      if (provedor.enviar_ao_motor === false) delete env[provedor.env];
    }
    return env;
  }

  function estadoPublico() {
    if (estado === 'parado' && !runtimeOk()) {
      return { estado: 'sem-runtime', detalhe: 'Rode "npm run ia:instalar" para instalar o motor de IA.', pendente, url: null };
    }
    return { estado, detalhe, pendente, url: estado === 'ligado' ? url : null };
  }

  async function iniciar() {
    parar({ silencioso: true });
    detalhe = null;
    if (!runtimeOk()) {
      estado = 'sem-runtime';
      detalhe = 'Rode "npm run ia:instalar" para instalar o motor de IA.';
      return estadoPublico();
    }
    if (cofre.estado() !== 'destrancado') {
      estado = 'cofre-trancado';
      detalhe = 'Destranque o cofre para o motor ler as chaves.';
      return estadoPublico();
    }
    estado = 'iniciando';
    pendente = false;
    try {
      chaveProxy = `sk-${crypto.randomBytes(16).toString('hex')}`;
      const env = ambienteBase(ambienteDasChaves(db, cofre));
      fs.mkdirSync(path.join(caminhos.iaHome, 'logs'), { recursive: true });
      const codigo = await (gerarConfig ? gerarConfig(env) : padraoGerarConfig(caminhos.python, env));
      if (codigo !== 0) {
        estado = 'sem-chaves';
        detalhe = 'Cadastre ao menos uma chave de provedor.';
        return estadoPublico();
      }
      const saida = fs.openSync(path.join(caminhos.iaHome, 'logs', 'proxy.out'), 'w');
      const config = path.join(caminhos.iaHome, 'config.yaml');
      const novoProcesso = criarProcesso(
        caminhos.python,
        ['-m', 'litellm.proxy.proxy_cli', '--config', config, '--port', String(porta), '--host', '127.0.0.1'],
        { cwd: caminhos.iaHome, env, shell: false, windowsHide: true, stdio: ['ignore', saida, saida] },
      );
      processo = novoProcesso;
      // Só o processo atual manda no estado. Sem essa comparação, o evento de saída do
      // processo antigo (morto no reinício) chegava depois e clobberava o estado do novo,
      // deixando o painel em "erro" com o proxy no ar e a porta ocupada por um órfão.
      novoProcesso.on?.('exit', () => {
        if (processo !== novoProcesso) return;
        if (estado === 'ligado' || estado === 'iniciando') {
          estado = 'erro';
          detalhe = 'O motor parou sozinho. Veja ~/.kora-forge/ia/logs/proxy.out.';
        }
        processo = null;
      });
      novoProcesso.on?.('error', () => {
        if (processo !== novoProcesso) return;
        estado = 'erro';
        detalhe = 'Não consegui iniciar o Python do runtime.';
      });
      for (let i = 0; i < tentativas; i += 1) {
        if (estado !== 'iniciando') return estadoPublico();
        if (await verificarSaude(url)) {
          estado = 'ligado';
          registrarEvento('motor_ia.ligado');
          return estadoPublico();
        }
        await new Promise((r) => setTimeout(r, esperaMs));
      }
      estado = 'erro';
      detalhe = 'O motor não respondeu a tempo. Veja ~/.kora-forge/ia/logs/proxy.out.';
      parar({ silencioso: true, manterEstado: true });
    } catch (erro) {
      estado = erro?.codigo === 'FORGE_VAULT_LOCKED' ? 'cofre-trancado' : 'erro';
      detalhe = estado === 'erro' ? 'Falha ao preparar o motor de IA.' : 'Destranque o cofre para o motor ler as chaves.';
    }
    return estadoPublico();
  }

  function parar({ silencioso = false, manterEstado = false } = {}) {
    if (processo) {
      try {
        pararProcesso(processo);
      } catch {
        // CP-4: falha ao parar não derruba o Forge
      }
      processo = null;
    }
    if (!manterEstado) estado = 'parado';
    if (!silencioso) registrarEvento('motor_ia.parado');
    return estadoPublico();
  }

  // As chaves mudaram: o motor precisa reiniciar para usá-las. A UI mostra "aplicar".
  function marcarPendente() {
    pendente = true;
  }

  // Uso interno do servidor (chat, copiloto). Nunca vai para resposta de rota.
  function acessoInterno() {
    return estado === 'ligado' ? { url, chave: chaveProxy } : null;
  }

  return { estado: estadoPublico, iniciar, parar, marcarPendente, acessoInterno, url };
}
